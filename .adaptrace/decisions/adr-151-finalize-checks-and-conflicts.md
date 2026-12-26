---
type: Decision
title: 確定の検査と、決定の競合の扱いを決める
decision_state: accepted
depends_on:
  - /decisions/adr-134-document-lifecycle.md
  - /decisions/adr-136-records-and-analysis.md
  - /decisions/adr-138-versions-and-finalize.md
  - /decisions/adr-146-one-hash-of-resource.md
created: { by: claude-code/claude-opus-5-6, at: 2026-12-25T14:29:19Z }
modified: { by: human:yutaponium, at: 2026-12-26T06:46:56Z }
finalized: { agreed_by: human:yutaponium, agreed_at: 2026-12-25, by: human:yutaponium, at: 2026-12-26T06:46:56Z }
generated: { by: claude-code/claude-opus-5-6, at: 2026-12-26T01:02:04Z }
content_sha256: { frontmatter: "v2:3fd93bc149e8342b124f8325c56523075a19a175d8a75ac2bee83181aa445501", body: "v2:b561c6b0b8ae7b1638318b9ed3a49860c7abd15e5a23d9d0f156624563d0e3bb" }
dependency_versions:
  /decisions/adr-134-document-lifecycle.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 3fd93bc1/b561c6b0 }
  /decisions/adr-136-records-and-analysis.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:05Z, of: 3fd93bc1/b561c6b0 }
  /decisions/adr-138-versions-and-finalize.md: { by: claude-code/claude-opus-5-6, at: 2026-12-22T19:48:03Z, of: 3fd93bc1/b561c6b0 }
  /decisions/adr-146-one-hash-of-resource.md: { by: claude-code/claude-opus-5-6, at: 2026-12-23T11:18:27Z, of: 3fd93bc1/b561c6b0 }
---

# ADR-151: 確定の検査と、決定の競合の扱いを決める

## 状況

- 機能3で、確定する `finalize` と、取り消す `revoke` を作る（`specs/005-finalize-revoke/`）。確定の前提の検査はADR-138の8で決めたが、次の点が決まっていない
  - `resource` のファイルを、記録したSHA-256と照合できない場合の扱い
  - 依存先の変化を見直していない文書を確定できるか
  - 確定する文書に残った `status: draft` の扱い
- ADR-134の4は、1つの文書を2つの文書が置き換えた状態と、取り消した文書を別の文書が置き換えた状態を、`validate` でエラーにすると決めている。どのように示し、誰が解消するかは、ADR-140で機能の仕様に送った
- 決定は、チームのリーダーなど、決まった人が行う。担当者の案どうしの競合は普通に起こるが、確定した決定どうしの競合は例外である

2026-12-25に、メンテナーがこの内容を承認した。3の実装が終わるまで下書きのまま残し、その後で確定する。

## 決定

### 1. `resource` のファイルを照合できなければ、確定を断る

`resource` がローカルのファイルを指すとき、`finalize` は必ず実物と照合する。

| ファイルの状態 | 動作 |
| --- | --- |
| `resource_sha256` がない | 確定と同時に、今のファイルのSHA-256を書く（ADR-146） |
| 記録と同じ | 確定する |
| 記録と違う | `unrecorded-change` で断り、`review --files` を案内する |
| ファイルがないか、読めない | `unreadable-file` で断る |

`decide` は、読めなくても断らない（ADR-150）。変更要求は後から判断し直せるが、確定した内容は変えられないので、`finalize` では扱いを変える。`sources` のファイルは照合しない。

`resource` は、バンドルの文書でないファイルか、URLを指す。バンドルの中のMarkdownファイルは、`index.md` と `log.md` も含めて指せない。バンドルの文書との関係は、依存関係のキーで表す。バンドルの外のMarkdownと、CSVなどのテキストファイル、バイナリファイルは指せる（2026-12-26、メンテナーの判断）。

- `finalize` と `new --finalize` は、`resource-in-bundle` で断る。Adaptraceが見直しの記録や写しを書くと、内容が同じでもSHA-256が変わる。確定した後は、この違いを解消できない
- 文書のパスとみなすのは、`.md` で終わる値だけである。`orders` や `/api/orders` のような値は、表やAPIなどの識別子とみなし、同じ名前の文書があっても推測しない。ファイルとして追跡しないので、SHA-256の違いも生じない
- `set` と `new` で断り、`validate` で警告する処理は、別のPRで作る。確定していない文書では `review` で解消できるので、エラーにはしない
- `sources` には、この決まりを適用しない。もとにした資料として文書を指すことがあり、確定した後も `review --files` で解消できる

### 2. 見直していない文書の確定を断る

`stale` に見直しの対象として出ている文書は、`not-reviewed` で断り、先に `review` で記録するよう案内する。見直し時期を過ぎただけ（`expired`）の文書は断らない。`resource` のファイルは、1に従う。型と、判断の結果にかかわらず同じとする。

版の下書きにもこの決まりを適用するかは、版の確定を作るときに決める。

### 3. 決定の競合は、Adaptraceが決めない

- `validate` は、競合していることと、関係するすべての文書を `competing-decisions` のエラーで示す
- 取り消した文書を置き換えた決定は、中止していれば数えない。ただし、中止した決定を後から別の決定が置き換え、その行き着く先が有効なら数える。取り消しで有効に戻った古い決定と、両方とも有効になるためである
- どの決定が正しいかを示さず、日時の新しさなどから推奨もしない。自動でも解消しない
- `show` は、関係する決定ごとに、記録した人、合意の記録、その決定を残すために実行するコマンドと結果を、同じ項目で並べる
- `stale`、`impact`、`progress` は、依存先が競合中であることと、候補の決定を `competing` に示す。ADR-134の4が定める仮の行き先は、計算のためだけに使い、決まった行き先として示さない
- 解消は、決定者が選んだ後に `revoke` で行う。3つ以上の決定が競合しているときは、1つずつ取り消せる。候補が増えていない競合は、書き込みを断る理由にしない
- 下書きどうしの競合はエラーにしない。`finalize` のプレビューに、競合する案として示す

### 4. 確定するときに、`status: draft` を削除する

`finalized` と同じ書き込みで削除する。残すと、OKFのほかのツールが下書きと受け取る（ADR-008）。

### 5. 断る理由のコードを3つ加える

| コード | `action` | 使う場面 |
| --- | --- | --- |
| `not-reviewed` | `ask-person` | 見直していない変化がある文書を確定しようとした |
| `decision-not-final` | `fix-command` | 承認でも却下でもない値で、決定か承認を確定しようとした |
| `resource-in-bundle` | `fix-command` | `resource` がバンドルの文書を指す文書を確定しようとした |

## 理由

- 確定した内容は後から変えられない。何を確定したかを確認できないまま固定にすると、誤りを取り消して作り直すことになる
- 見直していない文書を確定すると、古い前提のまま固定される。内容を変える必要がなければ、見直しの記録だけで確定できるので、負担は小さい
- 競合した決定のどちらを採るかは、合意の経緯を知る人にしか決められない。Adaptraceの役割は、競合に気付けるようにし、判断の材料を示すことである

## 検討した代替案

- `resource` のファイルを読めないとき、`decide` と同じく `confirm` で示して確定する：照合していない内容が固定になるので採らない。ファイルを読める人が確定すればよい
- `resource` で指せるファイルを、バイナリファイルに限る：CSV、OpenAPIの定義、SQLなど、テキスト形式の成果物を指せなくなるので採らない。問題になるのは、Adaptraceが記録を書くファイルだけである
- バンドルの文書は、記録を除いた内容のハッシュで照合する：`resource_sha256` の意味が2通りになり、ほかのツールで照合できなくなるので採らない
- 見直していない文書は、警告だけにして確定する：確定した後は本文を修正できず、見直しの結果を反映できないので採らない
- 新しい日時の決定を、優先する決定として示す：後に記録した決定が、後に合意した決定とは限らない
- 競合を解消する専用のコマンドを作る：`revoke` で足りる。例外の状態なので、操作を増やさない
- `status: draft` のある文書の確定を断る：確認できることがなく、手順が1つ増えるだけである

## 影響

- `tests/model/` のモデルに、2の決まりを加える。1はファイルを扱うので、コマンドのテストで確認する
- `docs/spec/schema.md` と英語版に、実装のPRごとに反映する
- 依存先の変化を見直していない文書は、先に `review` で記録しないと確定できない
