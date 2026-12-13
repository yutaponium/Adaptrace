---
type: Decision
title: 初めての版を依存元に書くのは、stamp が内容をそのまま記録するときだけにする
state: accepted
depends_on:
  - /decisions/adr-088-dependency-hash.md
  - /decisions/adr-097-first-record-ack.md
created: { by: claude-code/claude-opus-5-5, at: 2026-12-13T11:53:12Z }
modified: { by: claude-code/claude-opus-5-5, at: 2026-12-13T11:53:18Z }
supersedes: /decisions/adr-102-first-version-dependents.md
generated: { by: claude-code/claude-opus-5-5, at: 2026-12-13T11:53:18Z }
content_sha256: { frontmatter: "v1:15402f705c936d4d6139714599a802612da8a79cfc99039ce64738295a8b1bdc", body: "v1:9d0f6d8ef84818c00cd7069b59b7558f79463c92d35ffaf6c3cbb290863c83eb" }
dependency_versions:
  /decisions/adr-088-dependency-hash.md: { by: claude-code/claude-opus-5-5, at: 2026-12-10T06:26:46Z, of: 15402f70/9d0f6d8e }
  /decisions/adr-097-first-record-ack.md: { by: claude-code/claude-opus-5-5, at: 2026-12-13T06:45:49Z, of: 15402f70/9d0f6d8e }
---

# 初めての版を依存元に書くのは、stamp が内容をそのまま記録するときだけにする

## 背景

- ADR-102は、文書に初めて版ができる記録で、記録があって項目のない依存元に、その版を書くと決めた。記録する順番で `stale` の結果が変わらないようにするためだった
- 2026-12-13の6回目の設計のレビューで、書き込み自体が内容や意味を変える場合にも書いていたことが分かった。依存元は書き込みの前に記録しているので、その変更を見ていない。それでも見直し済みになっていた
  - `supersede` の新しい文書が手書きの場合、新しい文書に依存する文書が `stale` に出なかった
  - `review --meaning-changed`、`link`、`sync` の取り込みで題か本文が変わる場合も同じだった。`sync` では、v2の日時の比較なら示していた
- ADR-102の根拠は、依存元を後から記録しても同じ結果になることだった。書き込みの時点で起きる変更には、この根拠が当てはまらない
- 1つのファイルだけを返す `set` と `assess` は、同じ状況で断っていた。コマンドによって扱いが逆だった。`assess` が断って案内した `stamp` を実行すると、見直しの要る変更が見直し済みになった

## 決定

1. 初めての版を依存元に書くのは、`stamp`（MCPの `propose_stamp`）が文書の内容をそのまま記録するときだけにする。内容をそのまま記録するとは、`content_sha256` がないか、内容が `content_sha256` と同じことである
2. ほかのコマンドの記録では書かない。依存元は今までどおり `never reviewed against it` で `stale` に出る
   - 内容を変える書き込み：`supersede`、`link`、`sync` の取り込み、`set`、`assess` の更新案
   - 意味の変更を伝える記録：`review --meaning-changed`、`link --meaning-changed`
3. ADR-102の次の例外は残す。同じ `stamp` で記録する依存元にも、記録の後に項目がなければ書く。見直しの依頼が残っている依存先、廃止した依存先、書き込みの前に日時のあった依存先、読めない項目がある依存先には書かない。規則に合わない依存元は変えない。依存元の項目を安全に書けないときは、記録全体を断る
4. `set`、MCPの `propose_update`、`assess` の `generated` の更新案の拒否は、削除する。依存元が `stale` に出るので、安全な側になる
5. 記録のない文書への `review` と `link --reviewed` は、今までどおり断る。案内は、内容をそのまま記録するなら `stamp`、意味が変わったなら `--meaning-changed` とする
6. `stamp` の出力とJSONは、ADR-102のとおりとする。依存元の `record` は `dependency_versions` である。`link`、`review`、`supersede`、`sync` の出力に加えた依存元の項目（`dependents`、`firstVersionOf`、`first-version`）は削除する

## 結果

- 内容や意味を変える書き込みは、依存元に伝わる
- 手書きの文書を `stamp` だけで記録するなら、記録する順番によらず `stale` の結果が同じになる
- `stamp` の前に手で編集した、`content_sha256` のない文書では、依存元の記録の後に変えた内容も見直し済みになる。変えた日時が分からないためで、ADR-102と同じく受け入れる
